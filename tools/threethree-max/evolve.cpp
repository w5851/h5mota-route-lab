// Improve a complete witness by changing the priority of gates, including gates absent in the seed.
#define main unused_beam_main
#include "search.cpp"
#undef main
using Order=vector<int>;
mt19937 rng;
int pick(int n){return rng()%n;}
struct Trial {int value=-2000;vector<int> path;};
Trial evaluate(const Order& priorities,bool witness,const State* opening=nullptr){
    State s;
    if(opening)s=*opening;
    else {s.front=start;collect(s);}
    Trial trial;vector<int> moves;
    int threshold=buys.empty()?0:buys.back().threshold;
    while(true){
        if(s.front.has(warden) && s.money+1>=threshold && s.hp>cost(222,s.atk,s.def)){
            State end=s;take(end,warden);
            if(end.hp>trial.value){trial.value=end.hp;if(witness){trial.path=moves;trial.path.push_back(warden);}}
        }
        int chosen=-1;
        for(auto k:priorities){
            if(!s.front.has(k))continue;
            int t=typ[k];
            if((t==81&&!s.ky)||(t==83&&!s.kr)||cost(t,s.atk,s.def)>=s.hp)continue;
            chosen=k;break;
        }
        if(chosen<0){
            if(trial.value<0)trial.value=-2000+40*s.pots+s.atk*4+s.def*5+min(40,s.money);
            break;
        }
        if(witness)moves.push_back(chosen);
        take(s,chosen);collect(s);
    }
    return trial;
}
void mutate(Order&v){
    int a=pick(v.size()),b=pick(v.size());
    switch(pick(9)){
        case 0:case 1:swap(v[a],v[b]);break;
        case 2:if(a>b)swap(a,b);reverse(v.begin()+a,v.begin()+b+1);break;
        case 3:case 4:b=max(0,min((int)v.size()-1,a+pick(15)-7));[[fallthrough]];
        default:
            if(a<b)rotate(v.begin()+a,v.begin()+a+1,v.begin()+b+1);
            else if(a>b)rotate(v.begin()+b,v.begin()+a,v.begin()+a+1);
    }
}
#ifndef EVOLVE_LIBRARY
int main(int argc,char**argv){
    if(argc<8)return 2;
    ifstream g(argv[1]);cin.rdbuf(g.rdbuf());load();setPolicy(argv[2]);
    ifstream seeds(argv[3]);int k;Order root;Mask used;
    while(seeds>>k)if(k!=warden&&(typ[k]==81||typ[k]==83||(typ[k]>=200&&typ[k]!=222))&&!used.has(k)){used.set(k);root.push_back(k);}
    rng.seed(stoul(argv[4]));int iterations=stoi(argv[5]);dest=argv[6];incumbent=stoi(argv[7]);
    Order extra;for(int i=0;i<n;i++)if(!used.has(i)&&(typ[i]==81||typ[i]==83||(typ[i]>=200&&typ[i]!=222)))extra.push_back(i);
    shuffle(extra.begin(),extra.end(),rng);root.insert(root.end(),extra.begin(),extra.end());
    vector<Order> hall={root};int high=evaluate(root,false).value;long long evals=0;
    auto save=[&](const Order& o, int score){
        if(score<=incumbent)return;auto t=evaluate(o,true);assert(t.value==score);
        incumbent=score;ofstream f(dest);f<<"{\"score\":"<<score<<",\"policy\":\""<<policy<<"\",\"gates\":[";
        for(int j=0;j<(int)t.path.size();j++)f<<(j?",":"")<<t.path[j];f<<"]}\n";cerr<<"score "<<score<<" at "<<evals<<"\n";
    };
    save(root,high);
    while(evals<iterations){
        Order active=hall[pick(hall.size())];int score=evaluate(active,false).value;
        int span=1000+pick(1600);
        double strength=2+pick(17);
        for(int j=0;j<span&&evals<iterations;j++,evals++){
            auto candidate=active;int mutations=1+(pick(8)==0?2+pick(6):0);
            for(int u=0;u<mutations;u++)mutate(candidate);
            int value=evaluate(candidate,false).value;
            bool improve=value>high;
            if(improve){high=value;save(candidate,high);}
            if(improve|| (value>=high && pick(8)==0)){
                if(hall.size()<18)hall.push_back(candidate);else hall[1+pick(hall.size()-1)]=candidate;
            }
            double temp=.28+strength*(span-j)/span;
            if(value>=score || (value>=score-100 && uniform_real_distribution<double>(0,1)(rng)<exp((value-score)/temp))){active.swap(candidate);score=value;}
        }
    }
    cerr<<"evolution "<<policy<<" evaluations "<<evals<<" high "<<high<<"\n";return 0;
}
#endif
