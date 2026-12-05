// Assemble complete regional tours, then improve each feasible class without
// discarding its alternative entrance, extra heal, or earlier vampire fight.
#define QIYUE_FOCUS_LIBRARY
#include "focus.cpp"

namespace regional {
using namespace focused;
struct Group {
    Choice best, current;
    int visits=0;
};
map<int,Group> groups;
int regionKey(const Order& plan,const Order& rawSeq) {
    auto location=[&](int id){return indexOf(plan,id);};
    int water=indexOf(rawSeq,8);
    int heals=count_if(rawSeq.begin(),rawSeq.begin()+water,[](int id){return id>=546;});
    bool extra=location(42)<int(plan.size());
    bool early=location(21)<location(104);
    bool noVamp=location(21)==int(plan.size());
    bool northwestFirst=location(21)<location(164);
    bool noBlue=location(22)==int(plan.size());
    return min(heals,40)*32+extra+2*early+4*noVamp+8*northwestFirst+16*noBlue;
}
int admit(const Order& plan,int expected=-1) {
    Order seq;
    int left=0,debt=0;
    if(!expand(plan,seq,left,debt))return -1;
    int key=regionKey(plan,seq);
    if(expected!=-1&&key!=expected)return -1;
    Trial result=evaluatePlan(plan);
    if(!result.reached)return -1;
    auto [it,inserted]=groups.try_emplace(key);
    Group& g=it->second;
    if(inserted||result.hp>g.best.trial.hp){
        g.best={plan,result};
        if(inserted)g.current=g.best;
    }
    return key;
}
void append(Order& into,const Order& from){into.insert(into.end(),from.begin(),from.end());}
void fewerKeys(const Order& orig) {
    // 36 to 34 is a jump over a wall. This reaches 49 directly with neither
    // the usual northwestern blue door nor the yellow door at 51.
    Order prefix(orig.begin(),orig.begin()+indexOf(orig,38));
    const vector<Order> entrances={
        {38,22,21,20,36},{22,21,20,36},{38,22,21,36,20},
        {38,22,21,20,-1,36,51,52},{38,22,21,36,-1,51,52},
        {38,22,21,20,-1,19},{38,22,21,20,-1,36,51},
    };
    const vector<Order> local={
        {49,48,50,64,47},{49,50,64,48,47},{49,47,48,50,64},
        {50,49,64,48,47},{48,47,49,50,64},{47,48,49,50,64},
    };
    const vector<Order> attic={{3,4,229,17},{3,17,4,229},{17,3,4,229},{4,229,17,3}};
    for(const auto& in:entrances)for(const auto& rooms:local)for(const auto& top:attic)
        for(int firstTop=0;firstTop<2;firstTop++) {
        Order p=prefix;
        append(p,in);
        append(p,firstTop?top:rooms);
        append(p,firstTop?rooms:top);
        for(int id:{20,36,38})if(indexOf(p,id)==int(p.size()))p.push_back(id);
        append(p,{ALL,8,9,54,81,BOSS});
        for(int skip:{-1,203,175,120,124,154,186,211,223,29,48,50}) {
            for(int quick:{-1,36,49,47,17,8}) {
                Order trial=p;
                if(skip>=0)removeId(trial,skip);
                if(quick>=0)insertBefore(trial,{54},quick);
                proposals++;
                admit(trial);
            }
        }
    }
}
void mirrorVisits(const Order& orig) {
    // A center fly from the cleared potion at 190 lands on 34, behind the
    // northwestern doors. A shoe from 50 can later land on 80 in the center.
    for(int start:{98,220,221,126,86,154,199,150}) {
        for(int layout=0;layout<10;layout++)for(int gate:{0,1,2,3})
            for(int red:{86,154,199,150,96})for(int spend:{0,1,2,3})
            for(int extra:{0,1}) {
            Order p=orig;
            int anchor=start;
            if(anchor==red)continue;
            Order visit=layout&1?Order{49,48,47,3,4,229,17,64,50}:Order{49,50,48,64,47,3,4,229,17};
            if(layout==2||layout==3)visit={49,48,50,64,3,4,229,17,47};
            if(layout==4||layout==5)visit={49,50,64,48,47,17,3,4,229};
            if(layout==6||layout==7)visit={49,50,51,52,36,21,20,64,48,47,3,4,229,17};
            if(layout==8||layout==9)visit={49,48,50,64,47,3,4,229,17,51,52,36,21,20};
            if(gate>0&&layout<6) {
                Order wing=gate==1?Order{51,52,36,21,20}:gate==2?Order{51,52,36}:Order{19,20,21,36};
                visit.insert(visit.begin()+min(2,int(visit.size())),wing.begin(),wing.end());
            }
            if(spend&1)visit.insert(visit.begin(),-1);
            if(spend&2)visit.push_back(-1);
            insertBefore(p,visit,anchor);
            if(layout%2)removeId(p,22);
            if(extra)insertBefore(p,{78,319},red);
            else insertBefore(p,{319},red);
            insertBefore(p,{128},red);
            if(layout>=6||gate==1||gate==3) {
                // No late return to the same merchant is forced when the
                // entire western pocket is already cleared.
                if(indexOf(p,38)>indexOf(p,21)&&layout%2==0)removeId(p,22);
            }
            for(int changes=0;changes<3;changes++) {
                Order t=p;
                if(changes==1)insertBefore(t,{186},221);
                if(changes==2)insertBefore(t,{154,186},126);
                proposals++;
                admit(t);
            }
        }
    }
}
void enumerate(const Order& orig) {
    int start=indexOf(orig,78);
    if(start==int(orig.size()))throw runtime_error("missing western cut");
    const Order prefix(orig.begin(),orig.begin()+start);
    Order middle={78,319,137,186,110,96};
    Order entry={159,147,162,163};
    Order southeast={164,149,134,179,193,208,223,224,177,132};
    Order sword={102,100,73,89,298};
    vector<Order> northeast={
        {58,59,43,44,29,14,239,13,12,11,236,26,25},
        {40,25,26,11,236,12,13,14,239,29,44,59,43,58},
        {40,25,26,11,236,12,13,14,239,29,43,59,58},
    };
    vector<Order> northwest={
        {38,22,21,20,-1,36,51,52,50,49,64,48,47,3,4,229,17},
        {38,22,21,20,-1,19,49,50,64,48,47,3,4,229,17,36},
        {63,48,47,49,50,64,51,52,36,21,20,-1,3,4,229,17,38},
        {65,50,49,48,47,64,51,52,36,21,20,-1,3,4,229,17,38},
        {63,48,47,49,50,64,3,4,229,17,19,20,21,-1,36,38},
        {53,52,51,36,21,20,-1,50,49,64,48,47,3,4,229,17,38},
        {63,48,47,49,50,64,3,4,229,17,19,20,36,38},
    };
    // Entrance and southeast can be separated by an entire region. Keeping
    // their internal order supplies a base for subsequent single-event moves.
    array<int,6> permutation={0,1,2,3,4,5};
    do {
        int positions[6];
        for(int i=0;i<6;i++)positions[permutation[i]]=i;
        if(positions[1]>positions[2]||positions[0]>positions[3])continue;
        for(const Order& east:northeast)for(const Order& west:northwest) {
            array<const Order*,6> blocks={&middle,&entry,&southeast,&sword,&east,&west};
            Order route=prefix;
            for(int i:permutation)append(route,*blocks[i]);
            append(route,{ALL,8,9,54,81,BOSS});
            for(int potion:{298,58,29,22,36,164,8})for(int vampire:{-1,44,29,58,14,26}) {
                Order test=route;
                int mark=indexOf(test,potion)==int(test.size())?8:potion;
                insertBefore(test,{104},mark);
                if(vampire>=0){
                    if(indexOf(test,vampire)==int(test.size()))continue;
                    insertBefore(test,{42},vampire);
                }
                proposals++;
                admit(test);
            }
        }
    }while(next_permutation(permutation.begin(),permutation.end()));
}
void polish(Clock::time_point start,int seconds) {
    vector<int> keys;
    for(auto& entry:groups)keys.push_back(entry.first);
    if(keys.empty())throw runtime_error("no complete candidates");
    auto nowSeconds=[&]{return int(chrono::duration_cast<chrono::seconds>(Clock::now()-start).count());};
    while(nowSeconds()<seconds) {
        int key=keys[ri(keys.size())];
        Group& g=groups.at(key);
        g.current=g.best;
        for(int iteration=0;iteration<3800;iteration++) {
            Order plan=g.current.plan;
            if(ri(100)<45)localMove(plan,true);
            else if(ri(100)<20)regionalMove(plan,true);
            else adjustment(plan);
            if(ri(12)==0)localMove(plan,true);
            if(plan==g.current.plan)continue;
            proposals++;
            if(admit(plan,key)<0)continue;
            auto t=evaluatePlan(plan);
            double temp=205.*pow(.03,iteration/3800.);
            if(t.value>=g.current.trial.value || ri(100000)<100000.*exp((t.value-g.current.trial.value)/temp))
                g.current={move(plan),t};
        }
        g.visits++;
        publishStatus("running",nowSeconds());
    }
}
void saveGroups() {
    ofstream report(output/"groups.tsv");
    report<<"heals\textra42\tearly21\tskip21\tnorthwest_first\tskip22\tbest\tpolish_rounds\n";
    for(const auto& [k,g]:groups) {
        report<<k/32<<'\t'<<(k&1)<<'\t'<<bool(k&2)<<'\t'<<bool(k&4)<<'\t'<<bool(k&8)
              <<'\t'<<bool(k&16)<<'\t'<<g.best.trial.hp<<'\t'<<g.visits<<'\n';
        Order seq;int change=0,debt=0;
        if(!expand(g.best.plan,seq,change,debt))throw runtime_error("cannot expand class winner");
        auto checked=realSolve(seq,(output/("class-"+to_string(k))).string());
        if(!checked.complete||checked.score!=g.best.trial.hp)throw runtime_error("class reconstruction mismatch");
    }
}
int run(int argc,char** argv) {
    if(argc!=5)throw runtime_error("regional.exe ledger random_seed seconds new_output_dir");
    init();loadbase();rng.seed(stoul(argv[2]));
    output=argv[4];
    if(!filesystem::create_directory(output))throw runtime_error("output directory exists");
    auto start=Clock::now();
    auto p=compress(argv[1]);admit(p);
    if(record<=-INF)throw runtime_error("seed did not reproduce");
    fewerKeys(p);
    mirrorVisits(p);
    enumerate(p);
    saveGroups();
    polish(start,stoi(argv[3]));
    saveGroups();
    publishStatus("finished",int(chrono::duration_cast<chrono::seconds>(Clock::now()-start).count()));
    return 0;
}
}
int main(int argc,char** argv) {
    try{return regional::run(argc,argv);}
    catch(const exception& e){cerr<<e.what()<<"\n";return 2;}
}
