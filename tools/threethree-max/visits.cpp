// Search prep visits to the fairy and the final visit together. All moves are ordinary tile events.
#define EVOLVE_LIBRARY
#include "evolve.cpp"
struct Plan { Order prep, finish; int shop=0; };
struct Route { int score=-5000; Order prep,gates; };
bool affordable(const State&s,int k){
    if(!s.front.has(k))return false;
    int t=typ[k];return (t!=81||s.ky>0)&&(t!=83||s.kr>0)&&cost(t,s.atk,s.def)<s.hp;
}
void resetHero(State&s){
    s.hp=150;s.atk=10;s.def=0;s.ky=s.kr=s.money=s.pots=0;
}
void prepTake(State&s,int k){
    int t=typ[k];
    s.hp-=cost(t,s.atk,s.def);s.money+=t>=200;
    s.ky+=(t==21)-(t==81);s.kr+=(t==23)-(t==83);
    s.atk+=(t==27)+5*(t==35);s.def+=(t==28)+5*(t==36);s.hp+=300*(t==31);
    s.done.set(k);s.front.add(nb[k]);for(int w=0;w<3;w++)s.front.a[w]&=~s.done.a[w];
}
Route play(const Plan& b,bool keep){
    State s;s.front=start;Route result;int purchases=0;
    for(int step=0;step<300;step++){
        int chosen=-1;
        for(int k:b.prep)if(affordable(s,k)){chosen=k;break;}
        if(chosen<0){
            State fresh=s;resetHero(fresh);
            for(int k:b.prep)if(affordable(fresh,k)){chosen=k;break;}
            if(chosen<0)break;
            s=fresh;purchases=0;if(keep)result.prep.push_back(-8);
        }
        prepTake(s,chosen);if(keep)result.prep.push_back(chosen);
        if(!purchases){
            int price=b.shop==1?20:40;
            if(s.money>=price){
                s.money-=price;purchases++;
                if(b.shop==0)s.hp+=500;else if(b.shop==1)s.ky++;else if(b.shop==2)s.atk+=5;else s.def+=5;
                if(keep)result.prep.push_back(b.shop==0?-1:b.shop==1?-2:b.shop==2?-4:-3);
            }
        }
    }
    if(keep&&!result.prep.empty())result.prep.push_back(-8);
    resetHero(s);collect(s);
    Order gates;
    while(true){
        bool already=s.front.has(goal);
        if(already||(s.front.has(warden)&&s.hp>cost(222,s.atk,s.def))){
            State end=s;if(!already)take(end,warden);
            if(end.hp>result.score){result.score=end.hp;if(keep){result.gates=gates;if(!already)result.gates.push_back(warden);}}
        }
        int selected=-1;
        for(int k:b.finish)if(affordable(s,k)){selected=k;break;}
        if(selected<0){
            if(result.score<0)result.score=-3800+s.pots*80+s.atk*8+s.def*9+min(45,s.money);
            break;
        }
        if(keep)gates.push_back(selected);take(s,selected);collect(s);
    }
    return result;
}
void writeList(ostream& out,const Order& seq){
    out<<"[";for(size_t i=0;i<seq.size();i++)out<<(i?",":"")<<seq[i];out<<"]";
}
int main(int argc,char**argv){
    if(argc<9)return 2;
    ifstream graph(argv[1]);cin.rdbuf(graph.rdbuf());load();setPolicy(argv[2]);
    Plan root;Mask used;int k;ifstream pf(argv[3]);
    while(pf>>k)if(k>=0&&!used.has(k)){root.prep.push_back(k);used.set(k);}
    used={};ifstream ff(argv[4]);
    while(ff>>k)if(k>=0 && k!=warden&&(typ[k]==81||typ[k]==83||(typ[k]>=200&&typ[k]!=222))&&!used.has(k)){used.set(k);root.finish.push_back(k);}
    rng.seed(stoul(argv[5]));int iterations=stoi(argv[6]);dest=argv[7];incumbent=stoi(argv[8]);
    Order extra,pool;
    for(int i=0;i<n;i++){
        if(typ[i]!=89&&typ[i]!=45&&typ[i]!=46)pool.push_back(i);
        if(!used.has(i)&&(typ[i]==81||typ[i]==83||(typ[i]>=200&&typ[i]!=222)))extra.push_back(i);
    }
    shuffle(extra.begin(),extra.end(),rng);root.finish.insert(root.finish.end(),extra.begin(),extra.end());
    vector<Plan> hall={root};int high=play(root,false).score;
    auto save=[&](const Plan&p,int step){
        if(high<=incumbent)return;
        auto r=play(p,true);assert(r.score==high);incumbent=high;
        ofstream f(dest);f<<"{\"score\":"<<high<<",\"policy\":\""<<policy<<"\",\"prep\":";writeList(f,r.prep);
        f<<",\"gates\":";writeList(f,r.gates);f<<"}\n";
        cerr<<"best "<<high<<" at "<<step<<" prep "<<r.prep.size()<<" gates "<<r.gates.size()<<"\n";
    };
    save(root,0);int step=0;
    while(step<iterations){
        Plan current=hall[pick(hall.size())];int score=play(current,false).score;
        int length=1800+pick(3500);double temp=1+pick(35);
        for(int j=0;j<length&&step<iterations;j++,step++){
            Plan c=current;int num=1+(pick(10)==0?2+pick(8):0);
            for(int z=0;z<num;z++){
                int op=pick(100);
                if(op<48){mutate(c.finish);continue;}
                if(op<67&&c.prep.size()>1){mutate(c.prep);continue;}
                if(op<78&&!c.prep.empty()){c.prep.erase(c.prep.begin()+pick(c.prep.size()));continue;}
                if(op==99){c.shop=pick(4);continue;}
                int add=pool[pick(pool.size())];
                if(find(c.prep.begin(),c.prep.end(),add)==c.prep.end())
                    c.prep.insert(c.prep.begin()+pick(c.prep.size()+1),add);
            }
            int value=play(c,false).score;bool improved=value>high;
            if(improved){high=value;save(c,step);}
            if(improved||(value==high&&pick(12)==0)){
                if(hall.size()<20)hall.push_back(c);else hall[1+pick(hall.size()-1)]=c;
            }
            double heat=.3+temp*(length-j)/length;
            if(value>=score||(value>=score-120&&uniform_real_distribution<double>(0,1)(rng)<exp((value-score)/heat))){current=move(c);score=value;}
        }
    }
    cerr<<"visits "<<policy<<" tried "<<iterations<<" best "<<high<<"\n";return 0;
}
